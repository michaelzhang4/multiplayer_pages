// What a victory brings. A beaten ruler melts into its trophy: the power that was used against you belongs to whoever landed the last blow. And the four things
// that lie there, of which each of the two takes one: the cards belong to the page, their motion comes from here.
import { el } from '../../../core/dom.js';
import { formOf } from '../roster.js';
import { fit } from '../art/creatures.js';
import { face, figure, FOOT, padOf, painted, sharp, stood } from '../art/picture.js';
import { THINGS } from '../art/things.js';
import { bump, chances, clamp, EMBLEMS, inn, lerp, out, over, PALETTE, warm } from './light.js';
import { aura, between, blank, mirrored, shapeOf, trace } from './shape.js';
import { banner, colors, fade, figures, lettered, night, rise, STAR } from './text.js';

const TAU = Math.PI * 2;

const SITS = [-5, 1.03, 0.93], PIVOT = 0.94; // how a beaten ruler sits there: turned, wide and flat, around this height of its box. The same numbers as SITS in acts.js
/**
 * The beaten ruler as the fight has left it, in the box `p` on the page: the same picture, with its eyes shut and its head down, so that nobody sees where the
 * fight ends and my scene begins. Then it lifts its head, and stands (`foot`, `size`) in the middle.
 */
async function sitting(s, id, p) {
  const size = Math.min(p.w, p.h), k = fit(id, 1), f = figure(id, 1, size, { head: true }), pose = (z, x = 0, y = 0, turn = 0) => `translate(${x}px, ${y}px) rotate(${turn}deg) scale(${SITS[1] * z}, ${SITS[2] * z})`;
  const node = el('div', { class: 'pmm-sheet', style: { left: `${p.x - size / 2}px`, top: `${p.y - size / 2}px`, width: `${size}px`, height: `${size}px`, transformOrigin: `50% ${PIVOT * 100}%`, transform: pose(1, 0, 0, SITS[0]) } }, f);
  f.look(1.2); f.sleep(); s.atEnd(() => f.drop());
  await f.ready;
  return { node, rise(ms, to) {
    const z = to.size / (size * k), low = ((0.95 - FOOT) * k - (0.95 - PIVOT)) * size * z * SITS[2], x = to.x - p.x, y = to.foot + low - (p.y + size * (PIVOT - 0.5));
    s.run(node, [{ transform: pose(1, 0, 0, SITS[0]) }, { transform: pose(1.04 * z, x, y), offset: 0.75 }, { transform: pose(z, x, y) }], { duration: ms, easing: 'ease-in-out', fill: 'forwards' });
    for (const head of f.querySelectorAll('.is-head')) s.run(head, [{ transform: head.style.transform || 'none' }, { transform: 'none' }], { duration: ms * 0.75, easing: 'ease-in-out', fill: 'forwards' });
  } };
}

/**
 * `mine`: it goes to me, else to my partner, whose name is `friend`. `blow`: was that the one who landed the last blow, or did somebody else finish it?
 * `from`: where the ruler sits on the page, tired and with its eyes shut: from there it comes. `to`: where the trophy flies in the end, or a function that finds it.
 * `cards`: what is out of sight until then, `leave` is called when it may be seen.
 */
export async function trophy(s, { boss, relic, mine = true, blow = null, friend = '', from = null, to = null, cards = [], leave = () => {} }) {
  const { w, h } = s, c = PALETTE[boss.type], low = w > h * 1.15 && h < 560, cx = low ? w * 0.29 : w / 2, cy = h * (low ? 0.5 : 0.4), S = Math.min(w * 0.86, h * (low ? 0.86 : 0.48)), R = S * 0.31, s2 = R * 1.85;
  const sits = s.place(from), go = sits ? 240 : 0, T = { white: go + 260, melt: go + 460, pop: go + 1080, name: go + 1130, leave: go + 3150, end: go + 3500 };
  const side = mine ? 'mine' : 'theirs', dim = s.add(night(c)), back = s.light();
  const foot = cy + s2 * (FOOT - 0.5), room = low ? w * 0.46 : Math.min(w * 0.94, 1000);
  const word = lettered(s, relic.name, { room, high: h * (low ? 0.19 : 0.1) }), said = el('span', { class: 'pmm-yours', 'data-side': side }, `${boss.name}’s power is ${mine ? 'yours' : `${friend}’s`}`), what = el('p', { class: 'pmm-words' }, el('span', {}, figures(relic.words)));
  const text = el('div', { class: `pmm-caption is-${low ? 'low' : 'tall'}`, style: { ...colors(boss.type), left: low ? `${w * 0.52}px` : 0, right: low ? '2%' : 0, top: low ? '50%' : `${cy + R * 1.75}px` } }, said, word.node, what);
  for (const card of cards) s.hide(card);
  if (!s.calm) s.run(dim, [{ opacity: 0 }, { opacity: 1 }], { duration: 220 });
  // While it gets dark, both are painted and their shapes are read, one after the other
  const ready = s.until((async () => {
    await s.load(boss.id, 1);
    const open = s.draw(boss.id, 1), art = sits ? face(open).shut : open, pad = padOf(boss.id), breathe = () => s.pace.wait(16);
    const from = sits && !s.calm ? await sitting(s, boss.id, sits) : null;
    if (from) s.add(from.node); // at once: on the page underneath it is fading away already
    const beast = from?.node ?? s.add(stood(await painted(art, sharp(S), pad, { flip: true }), { x: cx, foot: cy + S * (FOOT - 0.5), size: S, pad, cls: 'is-hidden' })); await breathe();
    const prize = stood(await painted(relic.art, sharp(s2)), { x: cx, foot, size: s2, cls: 'is-hidden' });
    if (s.calm) return { beast, prize };
    await breathe(); const a = await shapeOf(art).then(mirrored, () => null); await breathe(); const b = await shapeOf(relic.art).catch(() => null); await breathe();
    warm(boss.type);
    return { beast, from, prize, shapes: a && b ? [a, b] : null };
  })(), 3000), { beast, from: seat, prize, shapes } = await ready ?? {};
  if (!prize) return;
  s.add(prize);
  if (!seat && !s.calm) beast.classList.remove('is-hidden');
  const front = s.light(), whose = blow === null ? null : banner(s, { side, text: `${mine ? 'You' : friend} ${blow ? 'landed the last blow' : 'did the most damage'}` }, low ? w * 0.52 : 0);
  const disc = (g, k) => { for (const [r, color] of [[1.02, c.ink], [0.96, c.light], [0.88, c.deep]]) { g.fillStyle = color; g.beginPath(); g.arc(cx, cy, R * r * k, 0, TAU); g.fill(); } };
  if (s.calm) {
    prize.classList.remove('is-hidden'); s.add(text);
    back.still((g) => { g.save(); g.translate(cx, cy); g.scale(R, R); EMBLEMS[boss.type](g, 5000, true); g.restore(); disc(g, 1); });
    await s.wait(3600);
    return;
  }

  const mix = blank(), rgb = [1, 3, 5].map((i) => parseInt(c.glow.slice(i, i + 2), 16));
  if (seat) seat.rise(go + 140, { x: cx, foot: cy + S * (FOOT - 0.5), size: S });
  else s.run(beast, [{ transform: 'scale(.7)', opacity: 0 }, { transform: 'scale(1.04)', opacity: 1, offset: 0.7 }, { transform: 'none' }], { duration: 240, easing: 'ease-out' });
  s.sound('gather');
  back.act(T.end, (g, _, t) => {
    const k = t - T.pop, gone = clamp((t - T.leave) / 200);
    back.glow(cx, cy, S * (k > 0 ? 0.75 : 0.6), c.glow, (k > 0 ? 0.7 : 0.45 * clamp(t / 500)) * (1 - gone));
    if (k > 0 && gone < 1) { g.save(); g.globalAlpha = 1 - gone; g.translate(cx, cy); g.scale(R * (1 - 0.3 * gone), R * (1 - 0.3 * gone)); EMBLEMS[boss.type](g, k, true); g.restore(); g.globalAlpha = 1 - gone; disc(g, over(k / 240)); g.globalAlpha = 1; }
  });
  if (shapes) front.act(T.pop + 150, (g, _, t) => {
    const a1 = clamp((t - T.white) / 180);
    if (a1 <= 0) return;
    const k = clamp((t - T.melt) / (T.pop - T.melt)), q = k * k * (3 - 2 * k), size = lerp(S, s2, q), p = new Path2D();
    between(shapes[0], shapes[1], q, mix);
    g.globalAlpha = t > T.pop ? 1 - (t - T.pop) / 150 : a1;
    g.translate(cx, cy); g.rotate(-1.1 * bump(q)); g.scale(1 + 0.16 * bump(q), 1 - 0.12 * bump(q));
    const light = aura(mix, rgb, 0.16), far = size * (0.5 + light.pad);
    g.save(); g.globalCompositeOperation = 'lighter'; g.drawImage(light.image, -far, -far, 2 * far, 2 * far); g.restore();
    trace(p, mix, { x: -size / 2, y: -size / 2, size }); g.fillStyle = '#fff'; g.fill(p);
  });
  const luck = chances(7); // its power is drawn out of the air into this one thing
  for (let i = 0; i < 40; i++) { const a = luck() * TAU, d = S * (0.5 + luck() * 0.5), size = 4 + luck() * 7, color = luck() > 0.5 ? c.light : c.main; front.act(460, (g, k) => { const q = inn(k); front.stamp('star', color, cx + Math.cos(a + 2.4 * k) * d * (1 - q), cy + Math.sin(a + 2.4 * k) * d * (1 - q), size * bump(k * 0.9 + 0.05), k * 6, c.ink); }, T.white + luck() * 420); }
  await s.wait(T.melt + 40);
  beast.classList.add('is-hidden');
  await s.wait(T.pop - T.melt - 40);
  prize.classList.remove('is-hidden');
  s.sound('trophy');
  const z = R / 100;
  front.toss(boss.type, { x: cx, y: cy, from: Array.from({ length: 48 }, (_, i) => (i % 2 ? cy + R * Math.sin(i - 1) : cx + R * Math.cos(i))), n: 40, speed: [300 * z, 980 * z], size: [6 * z, 14 * z], life: [500, 1200] });
  for (const [d, color, line] of [[0, '#ffffff', 22], [90, c.light, 15], [180, c.main, 10]]) front.ring(cx, cy, R * 0.5, R * 3.2, color, { ms: 560, line, delay: d });
  s.flash('#fff', 0.6, 170);
  s.run(prize, [{ transform: 'scale(1.7) rotate(-14deg)' }, { transform: 'scale(.88) rotate(5deg)', offset: 0.35 }, { transform: 'scale(1.08) rotate(-2deg)', offset: 0.62 }, { transform: 'none' }], { duration: 480, easing: 'ease-out' });
  await s.wait(T.name - T.pop);
  s.add(text); rise(s, said); word.play(60);
  s.run(what, [{ opacity: 0 }, { opacity: 0, transform: 'translateY(14px)', offset: 0.4 }, { opacity: 1, transform: 'none' }], { duration: 380, easing: 'ease-out' });
  await s.wait(T.leave - T.name);
  fade(s, text); fade(s, whose); fade(s, dim, T.end - T.leave);
  s.show(); leave();
  const place = s.place(to), p = place ?? { x: cx, y: mine ? h + s2 : -s2, w: s2 * 0.5 }; // to where it belongs, else off the page on the side of its owner
  if (place) s.hide(to);
  const dx = p.x - cx, dy = p.y + p.w * (FOOT - 0.5) - foot, bend = Math.min(w * 0.12, 90) * (mine ? -1 : 1);
  s.run(prize, Array.from({ length: 13 }, (_, i) => { const k = i / 12, q = k * k * (3 - 2 * k); return { transform: `translate(${(dx * q + bend * bump(k)).toFixed(1)}px, ${(dy * q).toFixed(1)}px) rotate(${((mine ? -1 : 1) * 360 * q).toFixed(1)}deg) scale(${lerp(1, p.w / s2, out(k * 1.1)).toFixed(4)})` }; }), { duration: T.end - T.leave, fill: 'forwards' });
  await s.wait(T.end - T.leave - 10);
  if (!place) return;
  prize.classList.add('is-hidden'); s.show();
  s.sound('pop');
  front.ring(p.x, p.y, p.w * 0.4, p.w * 1.6, c.light, { ms: 300, line: 5 });
  front.toss(boss.type, { x: p.x, y: p.y, n: 10, speed: [60, 200], size: [3, 7], life: [280, 560] });
  s.run(typeof to === 'function' ? to() : to, [{ scale: 1.7 }, { scale: 0.86, offset: 0.5 }, { scale: 1 }], { duration: 260, easing: 'ease-out' });
  await s.wait(420);
}

/**
 * Above the cards after a fight, for whoever has looked away: that you have won, the pet that did the most on each side, and in whose hands the power of the
 * ruler is now. null when there was no fight.
 */
export function wonLine({ phase, battle }, { me = 0, friend = '' }) {
  if (phase !== 'spoils' || !battle?.won) return null;
  const { star, stars, lines, trophy: got } = battle;
  return el('div', { class: 'pmm-won', 'data-testid': 'stars' }, el('b', {}, 'Won'), [me, 1 - me].map((n) => {
    const pet = lines[n].find((p) => p.u === stars[n]), has = got?.seat === n && THINGS[got.id];
    if (!pet && !has) return null;
    return el('span', { 'data-side': n === me ? 'mine' : 'theirs' },
      pet && [el('i', { class: 'pmm-won__star', role: 'img', 'aria-label': `Star of the fight${n === me ? '' : `, ${friend}`}`, html: STAR }), el('i', { class: 'pmm-won__pet' }, figure(pet.id, formOf(pet.steps))), el('em', {}, `+${star}/+${star}`)],
      has && el('i', { class: 'pmm-won__trophy', html: has }));
  }));
}

const art = (card) => card.firstElementChild;

/** What lies there to be taken falls onto its cards, one after the other. `cards`: elements of the page, the first child of each is its picture. */
export function deal(pace, sound, cards) {
  cards.forEach((card, i) => {
    pace.run(card, [{ opacity: 0, transform: 'translateY(30px) scale(.92)' }, { opacity: 1, transform: 'none' }], { duration: 240, delay: i * 80, fill: 'backwards', easing: 'ease-out' });
    pace.run(art(card), [{ transform: 'translateY(-170%) rotate(-28deg)', opacity: 0 }, { transform: 'scale(1.2, .76)', opacity: 1, offset: 0.52, easing: 'ease-out' }, { transform: 'translateY(-14%) scale(.95, 1.09)', offset: 0.72 }, { transform: 'scale(1.06, .94)', offset: 0.88 }, { transform: 'none' }], { duration: 540, delay: 130 + i * 95, fill: 'backwards', easing: 'ease-in' });
    pace.wait(410 + i * 95).then(() => { if (card.isConnected) sound('pop'); });
  });
}

/** Somebody has chosen: the thing hops, and the name is stamped on. It is the last child of the card. */
export function take(pace, sound, card, mine) {
  sound(mine ? 'coin' : 'card');
  pace.run(art(card), [{ transform: 'none' }, { transform: 'translateY(-18%) scale(1.14) rotate(-6deg)', offset: 0.4 }, { transform: 'scale(1.08, .92)', offset: 0.75 }, { transform: 'none' }], { duration: 360, easing: 'ease-out' });
  pace.run(card.lastElementChild, [{ scale: 2.4, rotate: '-16deg', opacity: 0 }, { scale: 0.9, rotate: '4deg', opacity: 1, offset: 0.6 }, { scale: 1, rotate: '0deg' }], { duration: 260, easing: 'ease-in' });
}

/** Both have one: what is left goes away, and the two things fly to whom they belong. */
export async function share(s, { cards, picks, to = [], me = 0, dark = () => {} }) {
  if (s.calm) { await s.wait(900); return; }
  dark();
  const c = PALETTE.spark, light = s.light(), clips = [], z = Math.max(0.7, Math.min(s.w, s.h) / 640), run = (...a) => { const clip = s.run(...a); if (clip) clips.push(clip); };
  const things = picks.map((i, p) => ({ card: cards[i], p, at: cards[i] && s.place(art(cards[i])) })).filter((x) => x.at);
  for (const card of cards) if (!things.some((x) => x.card === card)) run(card, [{ opacity: 1 }, { opacity: 0, transform: 'translateY(26px) scale(.9)' }], { duration: 240, fill: 'forwards', easing: 'ease-in' });
  await Promise.all(things.map(async ({ card, p, at }) => {
    const mine = p === me, goal = s.place(to[p]) ?? { x: s.w / 2, y: mine ? s.h + at.h : -at.h, w: at.w * 0.6 }, copy = s.add(el('div', { class: 'pmm-body', style: { left: `${at.x - at.w / 2}px`, top: `${at.y - at.h / 2}px`, width: `${at.w}px`, height: `${at.h}px` } }));
    copy.append(...[...art(card).childNodes].map((n) => n.cloneNode(true)));
    s.hide(art(card), 'opacity');
    run(card, [{ opacity: 1 }, { opacity: 0 }], { duration: 260, delay: 160, fill: 'forwards' });
    light.act(520, (g, k) => light.glow(at.x, at.y, at.w * (0.6 + 0.5 * out(k)), c.glow, 0.7 * bump(k)));
    light.ring(at.x, at.y, at.w * 0.35, at.w * 0.95, c.light, { ms: 380, line: 7 * z });
    s.run(copy, [{ transform: 'none' }, { transform: 'translateY(-16%) scale(1.34) rotate(-5deg)', offset: 0.55, easing: 'ease-in-out' }, { transform: 'translateY(-12%) scale(1.26) rotate(3deg)' }], { duration: 300, easing: 'ease-out', fill: 'forwards' });
    await s.wait(300);
    const dx = goal.x - at.x, dy = goal.y - at.y, ms = 460, side = mine ? 1 : -1, end = Math.max(0.2, Math.min(1, goal.w / at.w));
    let bend = side * Math.min(90, Math.abs(dy) * 0.24); // mine and yours take different ways, as long as that does not lead off the page
    const far = at.x + dx / 2 + bend + side * at.w * 0.5; if (far < 0 || far > s.w) bend *= -0.3;
    const spot = (k) => { const q = k * k * (3 - 2 * k); return { x: dx * q + bump(k) * bend, y: dy * q - at.h * 0.12 * (1 - q) }; };
    s.run(copy, Array.from({ length: 13 }, (_, n) => { const k = n / 12, m = spot(k); return { transform: `translate(${m.x}px, ${m.y}px) scale(${lerp(1.26, end, k)}) rotate(${lerp(3, side * 360, k * k)}deg)` }; }), { duration: ms, fill: 'forwards' });
    light.act(ms, (g, k) => { const m = spot(k); light.toss('spark', { x: at.x + m.x, y: at.y + m.y, n: 1, speed: [10, 60], size: [3 * z, 7 * z], life: [240, 520], shapes: ['star', 'dot'] }); });
    await s.wait(ms);
    copy.style.visibility = 'hidden';
    s.sound(mine ? 'coin' : 'card');
    light.ring(goal.x, goal.y, at.w * 0.15, at.w * 0.7, c.light, { ms: 300, line: 6 * z });
  }));
  await s.wait(100);
}
