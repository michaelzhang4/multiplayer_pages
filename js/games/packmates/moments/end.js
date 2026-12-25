// The end of a run. Won: everybody comes together for one photo, with the last ruler behind them. Lost: a fire at night, and one after the other falls asleep.
// Then the photo lies in its frame, everybody gets their awards, and the page stays: photo, awards, what one can do next. The first tap takes the photo at
// once, the second one shows the whole page. Whoever comes back later, or wants no movement, sees the finished page at once.
import { el, render } from '../../../core/dom.js';
import { unmet } from '../album.js';
import { regionName } from '../about.js';
import { floorOf } from '../logic.js';
import { createPace } from '../pace.js';
import { cut, measure, padOf, picture, sheetOf, tinted } from '../art/picture.js';
import { THINGS, badge } from '../art/things.js';
import { awards, nearly } from './awards.js';
import { createLight } from './light.js';
import { UNIT, fire, groupPhoto, hat } from './photo.js';
import { poster, ribbon, shipping } from './poster.js';

const DAYS = 9, EARLY = 350; // ms in which a tap was still meant for the page before
const px = (n) => `${n.toFixed(1)}px`;
const POP = 'cubic-bezier(.2, 1.5, .4, 1)', OUT = 'cubic-bezier(.2, .8, .3, 1)';
const drawn = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const ICONS = { share: drawn('M12 15V3.500M7.500 7.500L12 3.200L16.500 7.500M6 11H4.500V20.500H19.500V11H18'), copy: drawn('M9 8.500H20V21H9ZM15 5V3H4V15.500H6'), book: drawn('M12 6C9 3.800 5.500 3.600 3 4.300V19C5.500 18.300 9 18.500 12 20.600C15 18.500 18.500 18.300 21 19V4.300C18.500 3.600 15 3.800 12 6ZM12 6V20') };
const SHADE = '#c3b0f2', SHADES = 9; // whom one has not met yet stays a shape, as in the album
const STILL = { starter: ['starter', 'starters', 'had'], boss: ['boss', 'bosses', 'met'], pet: ['pet', 'pets', 'met'], last: ['last form', 'last forms', 'seen'] };
const still = (what, n) => { const [one, more, how] = STILL[what]; return `${n === 1 ? `One ${one}` : `${n} ${more}`} you have not ${how} yet.`; };
const frame = () => new Promise((ok) => { requestAnimationFrame(() => ok()); setTimeout(ok, 120); }); // a page that nobody looks at has no frames

/**
 * @param {object} o
 * @param {HTMLElement} o.box          the page of the game: positioned, everything is covered
 * @param {object} o.state             vetted, its phase is 'over'
 * @param {[string, string]} o.names
 * @param {boolean} o.fresh            it has just happened, on this page. Without it the finished page is there at once
 * @param {(text: string) => void} o.toast
 * @param {{ fresh: number, open: () => Promise } | null} o.album   how many are new in it, and how it is opened
 */
export function theEnd({ box, state, names, fresh = true, toast = () => {}, album = null, sound, draw, load, calm }) {
  const won = state.won === true, pace = createPace({ get matches() { return calm(); } }), look = getComputedStyle(box), born = performance.now();
  const colors = ['--p0', '--p1'].map((name, i) => look.getPropertyValue(name).trim() || ['#ff7a66', '#41cdbb'][i]);
  const list = awards(state, names), day = Math.min(DAYS, state.day + 1), hearts = state.hearts === 1 ? 'one heart' : `${state.hearts} hearts`;

  const photo = el('canvas', { role: 'img', 'aria-label': 'Group photo of both teams', width: 1000 * UNIT, height: 1000 * UNIT }), caption = el('figcaption', {});
  const figure = el('figure', { class: 'pmm-photo' }, photo, caption), back = el('canvas', { class: 'pmm-end__land', 'aria-hidden': 'true' });
  const rows = [[], []], given = []; // rows: by seat. given: as they are handed out
  const sides = [0, 1].map((seat) => el('section', { class: `pmm-side is-${seat}`, style: { '--who': colors[seat] } }, el('h3', {}, names[seat]), el('ol', { 'data-testid': `pm-awards-${seat}` })));
  const button = (id, icon, words, act) => el('button', { type: 'button', class: 'btn', 'data-testid': id, onclick: act }, el('i', { html: ICONS[icon] }), el('span', {}, words));
  const send = button('pm-photo-share', 'share', 'Share photo', () => shipped?.send().then((t) => t && toast(t))), copy = button('pm-photo-copy', 'copy', 'Copy photo', () => shipped?.copy?.().then((t) => t && toast(t)));
  const news = album?.fresh ? el('b', { class: 'pmm-new' }, `${album.fresh} new`) : null, book = album && button('pm-end-album', 'book', 'Album', async () => { await album.open(); news?.remove(); });
  if (news) book.append(news);
  send.disabled = true; copy.hidden = true;
  // Whom they have not met yet, only the fact. The next level is a button of the panel below
  const more = won && album ? unmet() : { ids: [] }, shades = more.ids.slice(0, SHADES).map((id) => [id, el('i')]);
  const next = more.ids.length ? el('div', { class: 'pmm-next', 'data-testid': 'pm-next' }, el('p', {}, el('span', { class: 'pmm-next__who', 'aria-hidden': 'true' }, shades.map(([, n]) => n)), still(more.what, more.ids.length))) : null;
  const dock = el('div', { class: 'pmm-end__dock', 'data-result-dock': '' }, next);
  const page = el('div', { class: 'pmm-end__page' }, figure, ...sides, el('div', { class: 'pmm-end__row' }, send, copy, book), dock);
  const stage = el('div', { class: 'pmm-end__stage', 'aria-hidden': 'true' }), shutter = el('button', { type: 'button', class: 'pmm-shutter', 'data-testid': 'pm-photo-take', 'aria-label': won ? 'Take the photo' : 'Go on', hidden: true });
  const node = el('section', { class: `pmm-end ${won ? 'is-won' : 'is-lost'}`, 'data-testid': 'pm-end', 'data-now': 'gathering', 'aria-label': 'The end of the run' }, back, stage, shutter, page);

  let closed = false, hasty = false, done = false, group = null, shipped = null, offered = null, wake = null, size = '';
  /** Waits, unless somebody has tapped. */
  const wait = (ms) => (hasty ? Promise.resolve() : new Promise((ok) => { wake = ok; pace.wait(ms).then(ok); }));
  const tap = () => { if (closed || done || performance.now() - born < EARLY) return; hasty = true; wake?.(); };

  // ---------------------------------------------------------------- where the live scene is

  function room() {
    const w = node.clientWidth || 1, h = node.clientHeight || 1, tall = h > w, side = Math.round(Math.min(w - (tall ? 16 : 150), h - (tall ? 200 : 28), 780));
    return { w, h, tall, side, left: Math.round((w - side) / 2), top: Math.round(tall ? (h - side) * 0.36 : (h - side) / 2), k: side / 1000 };
  }
  /** Long awards, or many words in the panel, need more room than the style knows of: then the photo gives way, if that helps. */
  function fitted() {
    page.style.removeProperty('--p');
    let over = page.scrollHeight - page.clientHeight;
    for (let i = 0; i < 3 && over > 0; i++) { // not only once: the words below a narrower photo may need one more line
      const before = page.style.getPropertyValue('--p');
      page.style.setProperty('--p', px(Math.max(118, photo.offsetWidth - over)));
      const now = page.scrollHeight - page.clientHeight;
      if (now >= over) { page.style.setProperty('--p', before); return; } // an empty value takes it away
      over = now;
    }
  }
  function paintBack() {
    const { w, h, left, top, side } = room(), scale = Math.min(2, globalThis.devicePixelRatio || 1, Math.sqrt(2.4e6 / (w * h))), sheet = group.backdrop(w, h, left, top, side, scale);
    back.width = sheet.width; back.height = sheet.height; back.getContext('2d').drawImage(sheet, 0, 0);
    size = `${w}x${h}`;
  }

  /** One creature of the live scene: it moves from side to side, what it is painted on hops. */
  function actor(p, r, home = p.home, wide = p.small) {
    const s = p.sheets, sheet = s.open ?? s.shut, all = wide * (1 + 2 * s.pad) * r.k, feet = ((home.foot - home.y) / wide + 0.5 + s.pad) / (1 + 2 * s.pad);
    sheet.className = p.flip ? 'is-flipped' : '';
    const n = el('div', { class: 'pmm-actor', style: { left: px(r.left + home.x * r.k - all / 2), top: px(r.top + home.y * r.k - all / 2), width: px(all), height: px(all), '--feet': `${(feet * 100).toFixed(1)}%` } }, el('i'), sheet);
    stage.append(n);
    return Object.assign(p, { node: n, sheet, all });
  }
  const idle = (p, i) => pace.run(p.sheet, p.flies ? [{ transform: 'translateY(0)' }, { transform: 'translateY(-4%)' }] : [{ transform: 'scale(1.02, .975)' }, { transform: 'scale(.985, 1.02)' }], { duration: 300 + (i % 4) * 45, delay: i * 23, iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' });
  function walk(p, i, r, from, ms, delay) {
    const hops = Math.max(3, Math.round(ms / 270)), high = p.flies ? 5 : 13;
    pace.run(p.node, [{ transform: `translateX(${px(from)})` }, { transform: 'none' }], { duration: ms, delay, easing: 'cubic-bezier(.3, .3, .5, 1)', fill: 'backwards' });
    pace.run(p.sheet, [{ transform: 'scale(1.06, .92)' }, { transform: `translateY(-${high}%) rotate(${i % 2 ? 5 : -5}deg) scale(.97, 1.04)`, offset: 0.5, easing: 'ease-in' }, { transform: 'scale(1.06, .92)' }], { duration: ms / hops, delay, iterations: hops, easing: 'ease-out' });
  }

  // ---------------------------------------------------------------- won: a group photo

  let finder = null, count = null, hint = null;
  /** What is there before anybody has come. */
  async function ahead(r) {
    pace.run(stage, [{ opacity: 0 }, { opacity: 1 }], { duration: won ? 300 : 700 });
    shutter.hidden = false; shutter.classList.toggle('is-side', !r.tall); shutter.classList.toggle('is-quiet', !won);
    hint = el('p', { class: 'pmm-hint', style: { top: px(r.tall ? Math.max(14, r.top - 62) : 14) } }, won ? 'Group photo' : `Fight ${day} of ${DAYS}`);
    if (!won) { stage.append(hint); return; }
    count = el('b');
    finder = el('div', { class: 'pmm-finder', style: { left: px(r.left), top: px(r.top), width: px(r.side), height: px(r.side) } }, ...['tl', 'tr', 'bl', 'br'].map((c) => el('i', { class: `is-${c}` })), count);
    stage.append(finder, hint);
  }
  async function gather(r) {
    const { order, host, hatOf } = group;
    let cap = null;
    if (host) {
      const H = { ...host, small: host.size, home: { ...host.at, foot: host.y } };
      actor(H, r);
      pace.run(H.node, [{ transform: 'scale(.34)', opacity: 0 }, { opacity: 1, offset: 0.15 }, { transform: 'none' }], { duration: 1150, delay: 150, easing: 'cubic-bezier(.3, .2, .4, 1)', fill: 'backwards' });
      pace.run(H.sheet, [{ transform: 'none' }, { transform: 'translateY(-5%) rotate(2deg)', offset: 0.5, easing: 'ease-in' }, { transform: 'none' }], { duration: 288, delay: 150, iterations: 4, easing: 'ease-out' });
      if (hatOf) {
        const box = hatOf.size * 1.7, c = el('canvas', { class: 'pmm-hat', width: box * UNIT, height: box * UNIT, style: { left: px(r.left + (hatOf.x - box / 2) * r.k), top: px(r.top + (hatOf.y - box * 0.8) * r.k), width: px(box * r.k), height: px(box * r.k) } }), g = c.getContext('2d');
        g.scale(UNIT, UNIT); hat(g, box / 2, box * 0.8, hatOf.size, hatOf.turn, colors); c.style.opacity = 0; stage.append(c); cap = c;
      }
    }
    order.slice().sort((a, b) => (b.back ? 1 : 0) - (a.back ? 1 : 0) || a.home.foot - b.home.foot).forEach((p, i) => { actor(p, r); walk(p, i, r, (p.seat ? 1 : -1) * ((p.seat ? r.w - r.left - p.home.x * r.k : r.left + p.home.x * r.k) + p.all * 0.6), 1150 + (i % 3) * 170, 120 + (i * 67) % 360); });
    stage.append(finder, hint);
    sound('stampede');
    await wait(1480); if (hasty) return;
    if (cap) { cap.style.opacity = 1; pace.run(cap, [{ transform: 'translateY(-260%) rotate(-50deg)' }, { transform: 'none', offset: 0.62, easing: 'ease-out' }, { transform: 'translateY(-14%) rotate(7deg)', offset: 0.8, easing: 'ease-in' }, { transform: 'none' }], { duration: 460, easing: 'ease-in' }); }
    order.forEach(idle);
    await wait(300); if (hasty) return;
    if (cap) sound('pop');
    render(hint, 'Closer together');
    for (const p of order) { const d = (p.seat ? -1 : 1) * (18 + Math.abs(500 - p.home.x) * 0.05) * r.k; p.close = d; pace.run(p.node, [{ transform: 'none' }, { transform: `translateX(${px(d)})` }], { duration: 420, delay: p.back ? 0 : 90, easing: POP, fill: 'both' }); }
    for (const n of [3, 2, 1]) {
      await wait(n === 3 ? 520 : 600); if (hasty) return;
      if (n === 2) render(hint, 'Smile');
      render(count, n); sound('tick');
      pace.run(count, [{ opacity: 0, transform: 'scale(2)' }, { opacity: 1, transform: 'scale(1)', offset: 0.3 }, { opacity: 1, transform: 'scale(.96)', offset: 0.75 }, { opacity: 0, transform: 'scale(.7)' }], { duration: 600, easing: 'ease-out', fill: 'both' });
      const late = order.find((p) => p.role === 'close');
      if (n === 1 && late) { stage.insertBefore(late.node, finder); strike(late, r, 560, 60); }
    }
    await wait(430); if (hasty) return;
    for (const p of order) if (!['close', 'blink'].includes(p.role)) strike(p, r, 330, 0);
    await wait(190);
  }
  /** Into its pose. The flash comes before it is quite there. */
  function strike(p, r, ms, delay) {
    const from = p.close ? `translateX(${px(p.close)})` : 'none', turn = p.role === 'flat' || p.role === 'hands' || p.up || p.turn ? p.pose.turn : p.pose.turn ?? 0;
    pace.run(p.node, [{ transform: `${from === 'none' ? 'translateX(0)' : from} rotate(0deg) scale(1)` }, { transform: `translate(${px((p.pose.x - p.home.x) * r.k)}, ${px((p.pose.y - p.home.y) * r.k)}) rotate(${turn}deg) scale(${(p.size / p.small).toFixed(3)})` }], { duration: ms, delay, easing: OUT, fill: 'both' });
  }

  // ---------------------------------------------------------------- lost: a fire at night

  async function rest(r) {
    const { order, host } = group, flame = el('canvas', { class: 'pmm-flame', width: 260, height: 260, style: { left: px(r.left + (500 - 110) * r.k), top: px(r.top + (900 - 180) * r.k), width: px(220 * r.k), height: px(220 * r.k) } }), g = flame.getContext('2d');
    g.scale(260 / 220, 260 / 220); fire(g, 110, 180, 172);
    if (host) actor({ ...host, small: host.size, home: { ...host.at, foot: host.y }, sheets: { ...host.sheets, open: host.sheets.shut } }, r);
    let lit = false;
    for (const p of order) { if (!p.back && !lit) { stage.append(flame); lit = true; } actor(p, r); }
    if (!lit) stage.append(flame);
    for (const p of order) pace.run(p.node, [{ opacity: 0 }, { opacity: 1 }], { duration: 450 });
    pace.run(flame, [{ transform: 'scale(1, .97)' }, { transform: 'scale(.95, 1.05) skewX(2deg)' }], { duration: 210, iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' });
    order.forEach((p, i) => pace.run(p.sheet, [{ transform: 'none' }, { transform: 'scale(1.015, .975)' }], { duration: 1100 + i * 40, iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' }));
    stage.append(hint);
    sound('hush');
    await wait(1100); if (hasty) return;
    render(hint, 'Good night');
    const sleepy = order.filter((p) => p.shut);
    for (const [i, p] of sleepy.entries()) {
      const shut = p.sheets.shut;
      shut.className = p.sheet.className; p.sheet.replaceWith(shut); p.sheet = shut;
      pace.run(shut, [{ transform: 'none' }, { transform: 'scale(1.03, .94)' }], { duration: 1300, iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' });
      strike({ ...p, close: 0 }, r, 620, 60);
      const [x, y] = group.dream(p), z = el('b', { class: 'pmm-zed', style: { left: px(r.left + x * r.k), top: px(r.top + y * r.k), fontSize: px(58 * r.k) } }, 'z');
      stage.append(z);
      pace.run(z, [{ opacity: 0, transform: 'translate(0, 30%) scale(.5)' }, { opacity: 1, offset: 0.3 }, { opacity: 0, transform: 'translate(60%, -170%) scale(1.25) rotate(14deg)' }], { duration: 1700, delay: 500, iterations: Infinity, easing: 'ease-out', fill: 'backwards' });
      if (i === 0) sound('snore');
      await wait(Math.max(140, 900 / sleepy.length)); if (hasty) return;
    }
    await wait(1200);
  }

  // ---------------------------------------------------------------- the photo in its frame, and the awards

  /** The frame begins as large as the live scene, so that the picture seems to stay, and then goes to its place. */
  function framed() {
    const r = room(), f = figure.getBoundingClientRect(), o = node.getBoundingClientRect(), k = r.side / photo.offsetWidth, fx = f.x + f.width / 2 - o.x, fy = f.y + f.height / 2 - o.y;
    const cx = photo.offsetLeft + photo.offsetWidth / 2 - figure.offsetWidth / 2, cy = photo.offsetTop + photo.offsetHeight / 2 - figure.offsetHeight / 2;
    return { rotate: '0deg', transform: `translate(${px(r.left + r.side / 2 - fx - k * cx)}, ${px(r.top + r.side / 2 - fy - k * cy)}) scale(${k.toFixed(4)})` };
  }
  const medal = (a, large) => el('i', { class: 'pmm-medal', html: ribbon(colors[a.seat]) }, a.pic ? cut(a.pic.open, a.pic.pad, a.pic.box, large ? 300 : 150) : el('i', { html: a.svg }));
  async function pictures() {
    for (const a of list) {
      if (a.pet) {
        const { id, form } = a.pet, known = group.order.find((p) => p.id === id && p.form === form), pad = padOf(id, form);
        if (known) a.pic = known.sheets; else { await load(id, form); const img = await picture(draw(id, form, `aw-${a.id}`), 280 * (1 + 2 * pad), 280 * (1 + 2 * pad), pad); await frame(); a.pic = { pad, box: measure(img, pad).box, open: sheetOf(img, 280, pad) }; }
      } else a.svg = a.thing ? THINGS[a.thing] : badge(a.sign);
      const li = el('li', { class: 'pmm-award', 'data-award': a.id }, medal(a), el('p', {}, el('b', {}, a.title), el('span', {}, a.words)));
      rows[a.seat].push(li); given.push([a, li]);
      sides[a.seat].lastChild.append(li);
    }
  }
  /** Large in the middle, so that both read it, and then to its place. */
  async function award(a, li, last) {
    const big = el('div', { class: 'pmm-big', style: { '--who': colors[a.seat] } }, medal(a, true), el('em', {}, names[a.seat]), el('strong', {}, a.title), el('p', {}, a.words));
    node.append(big);
    sound(last ? 'grown' : 'award');
    pace.run(big, [{ opacity: 0, transform: 'scale(.55) rotate(-7deg)' }, { opacity: 1, transform: 'scale(1.05) rotate(1.5deg)', offset: 0.6 }, { opacity: 1, transform: 'none' }], { duration: 340, easing: 'ease-out' });
    pace.run(big.firstChild, [{ transform: 'rotate(-26deg) scale(.6)' }, { transform: 'rotate(9deg) scale(1.08)', offset: 0.6 }, { transform: 'none' }], { duration: 560, easing: 'ease-out' });
    await wait(last ? 1750 : 1280);
    if (!hasty) {
      const f = li.getBoundingClientRect(), b = big.getBoundingClientRect();
      pace.run(big, [{ transform: 'none', opacity: 1 }, { opacity: 1, offset: 0.6 }, { transform: `translate(${px(f.x + f.width / 2 - b.x - b.width / 2)}, ${px(f.y + f.height / 2 - b.y - b.height / 2)}) scale(${(f.width / b.width).toFixed(3)})`, opacity: 0 }], { duration: 300, easing: 'ease-in', fill: 'forwards' });
      await wait(230);
    }
    li.classList.add('is-there');
    pace.run(li, [{ transform: 'scale(1.12)' }, { transform: 'none' }], { duration: 260, easing: OUT });
    if (hasty) return big.remove();
    pace.wait(90).then(() => big.remove());
  }

  /** The page as it stays. */
  function finish(loud) {
    if (done || closed) return;
    done = true;
    fitted();
    stage.replaceChildren(); shutter.hidden = true;
    for (const n of node.querySelectorAll('.pmm-big, .pmm-end__flash')) n.remove();
    for (const [, li] of given) li.classList.add('is-there');
    node.dataset.now = 'done'; node.classList.add('is-framed');
    if (loud) {
      sound(won ? 'cheer' : 'mend');
      pace.run(dock, [{ transform: 'translateY(60%)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 420, easing: OUT });
      if (won && !pace.calm) party();
    }
    offer();
    offered.then(() => { empty([...group?.sheets() ?? [], ...list.map((a) => a.pic?.open).filter(Boolean)]); return shadows(); }).catch(() => {});
  }
  /** One after the other, when everything that matters more is there. */
  async function shadows() {
    for (const [i, [id, n]] of shades.entries()) {
      await load(id, more.form); await frame();
      if (closed) return;
      const pad = padOf(id, more.form), img = await picture(draw(id, more.form, `nx-${i}`), 96 * (1 + 2 * pad), 96 * (1 + 2 * pad), pad), c = tinted(cut(sheetOf(img, 96, pad), pad, measure(img, pad).box, 96), SHADE);
      if (closed) return;
      n.append(c);
      pace.run(c, [{ transform: 'scale(.3)', opacity: 0 }, { transform: 'scale(1.12)', opacity: 1, offset: 0.65 }, { transform: 'none' }], { duration: 240, easing: 'ease-out' });
    }
  }
  function party() {
    const c = el('canvas', { class: 'pmm-end__party', 'aria-hidden': 'true' }), light = createLight(c, pace), w = node.clientWidth, h = node.clientHeight;
    node.append(c); light.fit(w, h);
    for (const [x, from, to] of [[0, -1.45, -0.75], [w, -2.4, -1.7]]) light.toss('fire', { x, y: h * 0.86, n: 34, speed: [h * 0.7, h * 1.6], angle: [from, to], size: [4, 8], life: [1500, 2600], fall: h * 1.05, drag: 0.9, shapes: ['paper'], colors: [...colors, '#ffd23f', '#ff7eb6', '#fff'], ink: '#241536' });
    pace.wait(2800).then(() => { light.stop(); c.remove(); });
  }
  /** What nobody looks at any more is emptied: that gives its memory back at once, and a phone has little of it. */
  const empty = (sheets) => { for (const c of sheets) c.width = c.height = 0; };
  /** The picture for friends. It is made while an award stands still, because that takes a slow phone a moment. */
  const offer = () => { offered ??= prepare(); };
  async function prepare() {
    if (!group?.caption) { send.hidden = true; return; }
    try {
      const where = regionName(state.route[floorOf(Math.min(DAYS - 1, state.day))]?.region), sheet = await poster({
        won, photo, caption: group.caption, title: won ? 'We made it!' : `Fight ${day} of ${DAYS}`, names, colors, // it is sent to others, so it speaks for the two of them
        under: won ? `Level ${state.level}, with ${hearts} left` : `${where}, level ${state.level}`,
        awards: given.map(([a]) => ({ seat: a.seat, title: a.title, words: a.words, image: a.pic ? cut(a.pic.open, a.pic.pad, a.pic.box, 130) : null, svg: a.svg })),
      });
      shipped = await shipping(sheet);
      if (closed) return;
      render(send.lastChild, shipped.kind === 'share' ? 'Share photo' : 'Save photo');
      send.disabled = false; copy.hidden = !shipped.copy;
      node.dataset.photo = 'ready';
    } catch (e) { console.error('moments', e); send.hidden = true; }
  }

  async function run() {
    const show = fresh && !pace.calm;
    let r = room();
    group = groupPhoto({ state, draw, load, colors, wide: Math.max(1, (r.w / r.side) * 1.02), breathe: frame });
    group.ready.catch(() => {});
    await group.land;
    if (closed) return;
    r = room(); paintBack();
    if (show) { pace.run(back, [{ opacity: 0 }, { opacity: 1 }], { duration: 320 }); await ahead(r); }
    await group.ready;
    if (closed) return;
    const made = (async () => { await frame(); photo.getContext('2d').drawImage(group.paint(), 0, 0); render(caption, group.caption); photo.setAttribute('aria-label', `Group photo of both teams. ${group.caption}`); await pictures(); })();
    made.catch(() => {});
    if (!show) { await made; finish(false); return; }

    await (won ? gather(r) : rest(r));
    await made;
    if (closed) return;
    hasty = false;
    shutter.hidden = true;
    node.dataset.now = 'photo'; node.classList.add('is-framed');
    fitted();
    const start = framed();
    if (won) {
      const flash = el('div', { class: 'pmm-end__flash' });
      node.append(flash); sound('shutter');
      pace.run(flash, [{ opacity: 1 }, { opacity: 1, offset: 0.16 }, { opacity: 0 }], { duration: 620, easing: 'ease-out', fill: 'both' });
    } else pace.run(figure, [{ opacity: 0 }, { opacity: 1 }], { duration: 500 });
    const kept = pace.run(figure, [start, start], { duration: 60000, fill: 'both' });
    stage.replaceChildren();
    await wait(won ? 1250 : 900);
    if (closed) return;
    kept?.cancel();
    pace.run(figure, [start, { rotate: '-2deg', transform: 'none' }], { duration: 620, easing: 'cubic-bezier(.5, 0, .2, 1)' });
    node.dataset.now = 'awards';
    if (won) sound('win');
    await wait(620);
    for (const [i, [a, li]] of given.entries()) { if (hasty || closed) break; if (i === 1) pace.wait(620).then(() => { if (!closed) offer(); }); await award(a, li, i >= given.length - 1); }
    finish(true);
  }

  node.addEventListener('click', (e) => { if (!done && !e.target.closest('.btn')) tap(); });
  const onKey = (e) => { if (done || closed || e.defaultPrevented || !['Escape', 'Enter', ' '].includes(e.key) || /^(INPUT|TEXTAREA|BUTTON)$/.test(document.activeElement?.tagName ?? '')) return; e.preventDefault(); tap(); };
  document.addEventListener('keydown', onKey);
  // Turned around, or the chat has opened: the page finds its new shape by itself, only the land is painted again
  const seen = new ResizeObserver(() => { if (!size || closed || `${node.clientWidth}x${node.clientHeight}` === size) return; paintBack(); fitted(); if (!done && node.dataset.now !== 'awards') tap(); });
  box.append(node); seen.observe(node);
  // Whatever goes wrong with the pictures, one can always go on from here
  run().catch((e) => { console.error('moments', e); finish(false); });

  const near = won ? '' : nearly(state);
  return {
    node, dock,
    /** The sentence for the shell's panel after a lost run. */
    words: won ? '' : [`Fight ${day} of ${DAYS}.`, near, 'One more?'].filter(Boolean).join(' '),
    close() { closed = true; document.removeEventListener('keydown', onKey); seen.disconnect(); pace.stop(); node.remove(); Promise.resolve(offered).then(() => empty([...node.querySelectorAll('canvas'), ...group?.sheets() ?? []])); },
  };
}
