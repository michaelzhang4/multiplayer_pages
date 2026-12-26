// The book of the album: a dialog with a page for every type, every land, the trophies and the levels, two of them side by side where there is room. What you have is a sticker, what you have not is a dark shape
// with a question mark. Only the open pages are painted, one creature after the other, and each of them only once. What is new gets stuck in while you look.
import { el, render } from '../../../core/dom.js';
import { openDialog } from '../../../core/ui.js';
import { LEVEL, RELIC, TYPE, ability, foeCard, nameOf, regionName, relicLine } from '../about.js';
import { IDS, PETS, REGIONS, TYPES, WILD, WILD_IDS } from '../roster.js';
import { drawnLater, isDrawn } from '../art/creatures.js';
import { edged, padOf, picture, sheetOf, tinted } from '../art/picture.js';
import { badge, landSign, trophy, typeBadge } from '../art/things.js';

const LEVELS = 5, DAYS = 9, SWIPE = 44, KEPT = 12e6; // KEPT: so many pixels of stickers are remembered, on a phone all 150 of them
const DARK = '#3a2c63', EDGE = '#fffdf6';
const frame = () => new Promise((ok) => { requestAnimationFrame(() => ok()); setTimeout(ok, 120); }); // a page that nobody looks at has no frames
const pets = (type) => IDS.filter((id) => PETS[id].type === type).flatMap((id) => [1, 2, 3].map((form) => ({ word: `${id}.${form}`, id, form, type })));
const wild = (region) => ['small', 'elite', 'boss'].flatMap((kind) => WILD_IDS.filter((id) => WILD[id].region === region && WILD[id].kind === kind)).map((id) => ({ word: id, id, form: 1, type: WILD[id].type, wild: true }));
const trophies = () => REGIONS.flatMap((region) => WILD_IDS.filter((id) => WILD[id].region === region && WILD[id].trophy)).map((id) => ({ word: WILD[id].trophy, trophy: WILD[id].trophy, of: id, type: WILD[id].type }));
const PAGES = [
  ...TYPES.map((type) => ({ name: TYPE[type], icon: () => typeBadge(type), all: pets(type) })),
  ...REGIONS.map((region) => ({ name: regionName(region), icon: () => landSign(region), all: wild(region), square: true })),
  { name: 'Trophies', icon: () => badge('star'), all: trophies(), square: true }, { name: 'Levels', icon: () => badge('over'), levels: true, all: [] },
];

/** What one can read about it. */
function told(it, has, have) {
  if (it.trophy) return has ? [RELIC[it.trophy][0], relicLine(it.trophy) || `A present from ${nameOf(it.of)}, for the album.`] : ['Not yet yours', `${regionName(WILD[it.of].region)}: beat the ruler that has it.`];
  if (it.wild) {
    if (has) return [nameOf(it.id), foeCard({ id: it.id, atk: 0, hp: 0 }).lines[0] ?? `An enemy from ${regionName(WILD[it.id].region).toLowerCase()}.`];
    return ['Not met yet', `${TYPE[it.type]}. ${WILD[it.id].kind === 'boss' ? 'It rules' : 'It lives on'} ${regionName(WILD[it.id].region).toLowerCase()}.`];
  }
  if (has) return [nameOf(it.id, it.form), ability({ id: it.id, steps: [0, 2, 5][it.form - 1] })];
  const before = it.form > 1 && have.has(`${it.id}.${it.form - 1}`);
  return ['Not met yet', before ? `${nameOf(it.id, it.form - 1)} grows into it.` : `${TYPE[it.type]}. ${it.form > 1 ? 'Somebody grows into it.' : PETS[it.id].tier ? 'It waits for you in a shop, or in an egg.' : 'You can choose it when a run begins.'}`];
}

const sentence = (title, words) => el('p', {}, el('b', {}, title), words ? ` ${words}` : '');

/**
 * @param {{ album: { have: Set<string>, levels, fresh: Set<string> }, draw, load, sound }} o
 * @returns {{ closed: Promise, close(): void }}
 */
export function openBook({ album, draw, load, sound }) {
  const { have, levels, fresh } = album, calm = matchMedia('(prefers-reduced-motion: reduce)').matches, kept = new Map(), stuck = new Set(), prefix = `ab${Date.now().toString(36)}`;
  const count = (p) => (p.levels ? [Object.values(levels).filter((l) => l.won).length, LEVELS] : [p.all.filter((it) => have.has(it.word)).length, p.all.length]), news = (p) => p.all.filter((it) => fresh.has(it.word)).length;
  const total = PAGES.filter((p) => !p.levels).reduce((n, p) => n + p.all.length, 0);
  let at = -1, turn = 0, two = false, low = false, size = 0, abreast = {}, copies = 0, gone = false, chosen = null, held = 0; // held: pixels that are remembered. abreast: so many families stand in a row, on each open page. chosen: whom the line tells about

  const spread = el('div', { class: 'pmm-book__spread', 'data-testid': 'album-pages' }), said = el('p', { class: 'pmm-book__said', 'data-testid': 'album-said', 'aria-live': 'polite' });
  // Every sentence there is lies in the same place, unseen. So the line is as high as the longest one needs, from the beginning, and nothing moves when one taps.
  const room = el('div', { class: 'pmm-book__room', 'aria-hidden': 'true' }, PAGES.flatMap((p) => p.all).map((it) => sentence(...told(it, have.has(it.word), have))));
  const tabs = PAGES.map((p, i) => el('button', { type: 'button', class: 'pmm-tab', 'data-testid': `album-tab-${i}`, 'aria-label': p.name, onclick: () => go(i) }, el('i', { html: p.icon() }), news(p) ? el('b', {}, news(p)) : null));
  const back = el('button', { type: 'button', class: 'pmm-book__turn is-back', 'aria-label': 'Page before', 'data-testid': 'album-back', onclick: () => go(at - (two ? 2 : 1)) }), next = el('button', { type: 'button', class: 'pmm-book__turn is-next', 'aria-label': 'Next page', 'data-testid': 'album-next', onclick: () => go(at + (two ? 2 : 1)) });
  for (const [b, d] of [[back, 'M15 4L7 12L15 20'], [next, 'M9 4L17 12L9 20']]) b.append(el('i', { html: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="3.400" stroke-linecap="round" stroke-linejoin="round"/></svg>` }));
  const close = el('button', { type: 'button', class: 'pmm-book__close', 'aria-label': 'Close', 'data-testid': 'album-close', autofocus: true, onclick: () => dialog.close() }, el('i', { html: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5L19 19M19 5L5 19" fill="none" stroke="currentColor" stroke-width="3.400" stroke-linecap="round"/></svg>' }));
  const dialog = el('dialog', { class: 'dialog g-packmates pmm-book', 'aria-label': 'Album', 'data-testid': 'album' },
    el('header', { class: 'pmm-book__head' }, el('h2', {}, 'Album'), el('span', { 'data-testid': 'album-count' }, `${have.size} of ${total}`), close), spread, el('div', { class: 'pmm-book__foot' }, said, room), el('nav', { class: 'pmm-book__tabs', 'aria-label': 'Pages' }, back, ...tabs, next));

  // ---------------------------------------------------------------- stickers

  /** A creature or a trophy, ready to be stuck in: with a white edge and a little shadow, or as a dark shape. `there`: not one that only stands in for a drawing that has not come. That is not kept. */
  async function sticker(it, has, px) {
    const key = `${it.word}.${has}.${px}`;
    if (kept.has(key)) return kept.get(key);
    if (!it.trophy) await load(it.id, it.form);
    const there = !!it.trophy || isDrawn(it.id, it.form), pad = it.trophy ? 0.14 : Math.max(0.12, padOf(it.id, it.form)), frame = px / (1 + 2 * pad), svg = it.trophy ? trophy(it.trophy, `${prefix}${++copies}`) : draw(it.id, it.form, `${prefix}${++copies}`);
    const plain = sheetOf(await picture(svg, px, px, pad), frame, pad), c = Object.assign(document.createElement('canvas'), { there }), g = c.getContext('2d');
    c.width = plain.width; c.height = plain.height;
    if (has) {
      const cut = edged(plain, [[Math.max(2, px * 0.024), EDGE]]);
      g.globalAlpha = 0.26; g.drawImage(tinted(cut, '#2a1b3d'), px * 0.008, px * 0.02); g.globalAlpha = 1; g.drawImage(cut, 0, 0);
    } else { g.globalAlpha = 0.92; g.drawImage(tinted(plain, DARK), 0, 0); }
    if (there) { kept.set(key, c); held += c.width * c.height; }
    for (const [old, x] of kept) { if (held <= KEPT) break; kept.delete(old); held -= x.width * x.height; }
    return c;
  }

  /** `plain`: everything on this page is of the same type, so nobody has to say it twelve times. */
  function slot(it, i, plain) {
    const has = have.has(it.word), isNew = has && fresh.has(it.word) && !stuck.has(it.word), [title] = told(it, has, have);
    const n = el('button', { type: 'button', class: `pmm-slot${has ? ' has-it' : ''}${isNew ? ' is-new' : ''}`, 'data-word': it.word, 'aria-label': has ? title : `Not met yet, ${TYPE[it.type]}`, style: { '--turn': `${((i * 37) % 9) - 4}deg` }, onclick: () => tell(it, n) },
      el('i', { class: 'pmm-slot__pic' }), has ? null : el('em', { 'aria-hidden': 'true' }, '?'), el('span', {}, has ? title : plain ? '' : TYPE[it.type]));
    return n;
  }
  function tell(it, n) {
    const has = have.has(it.word), [title, words] = told(it, has, have);
    for (const x of spread.querySelectorAll('.is-told')) x.classList.remove('is-told');
    n?.classList.add('is-told');
    chosen = it;
    render(said, ...sentence(title, words).childNodes);
  }

  function pageOf(p, index) {
    const [n, of] = count(p), columns = 3 * abreast[index], rows = Math.ceil(p.all.length / columns);
    const body = p.levels ? el('ol', { class: 'pmm-levels' }, Array.from({ length: LEVELS }, (_, i) => {
      const l = levels[i + 1], won = (l?.won ?? 0) > 0;
      return el('li', { class: won ? 'is-won' : '' }, el('b', {}, i + 1), el('p', {}, LEVEL[i + 1], el('span', {}, won ? `Won ${l.won === 1 ? 'once' : l.won === 2 ? 'twice' : `${l.won} times`}.` : l?.best ? `Your best: fight ${l.best} of ${DAYS}.` : 'Not tried yet.')), won ? el('i', { html: badge('star') }) : null);
    })) : el('div', { class: `pmm-slots${p.square ? ' is-square' : ''}${abreast[index] > 1 ? ' is-abreast' : ''}`, style: { '--cols': columns, '--rows': rows } }, p.all.map((it, k) => slot(it, k, !p.square)));
    return el('section', { class: 'pmm-page', 'data-page': index, 'aria-label': p.name }, el('header', {}, el('i', { html: p.icon() }), el('h3', {}, p.name), el('span', {}, `${n} of ${of}`)), body);
  }

  const own = (c) => { const o = document.createElement('canvas'); o.width = c.width; o.height = c.height; o.getContext('2d').drawImage(c, 0, 0); return o; };
  /** All drawings are fetched at once, but painted one in each frame, so that a slow phone can still turn the page. First the empty page has to be seen. */
  async function fill(mine) {
    await frame(); await frame();
    if (gone || mine !== turn) return;
    const slots = [...spread.querySelectorAll('.pmm-slot')], px = Math.round(size * Math.min(2.5, Math.max(1, globalThis.devicePixelRatio || 1))), later = [];
    const items = slots.map((n) => { const it = PAGES[Number(n.closest('.pmm-page').dataset.page)].all.find((x) => x.word === n.dataset.word), isNew = n.classList.contains('is-new') && !calm; if (isNew) later.push([n, it]); return [n, it, have.has(it.word) && !isNew]; });
    for (const [, it] of items) if (!it.trophy) load(it.id, it.form)?.catch?.(() => {});
    for (const [n, it, has] of items) {
      const c = await sticker(it, has, px).catch(() => null);
      if (gone || mine !== turn) return;
      if (c) n.firstChild.replaceChildren(own(c));
      if (c && !c.there) drawnLater(it.id, it.form, async () => { const real = await sticker(it, has || stuck.has(it.word), px).catch(() => null); if (real && !gone && mine === turn) n.firstChild.replaceChildren(own(real)); });
      await frame();
      if (gone || mine !== turn) return;
    }
    for (const [n, it] of later) { // this is what one opens an album for
      const c = await sticker(it, true, px).catch(() => null);
      if (gone || mine !== turn) return;
      if (!c) continue;
      stuck.add(it.word);
      const o = own(c);
      n.firstChild.replaceChildren(o); n.classList.add('is-stuck');
      o.animate([{ opacity: 0, transform: 'translateY(-34%) scale(1.7) rotate(-16deg)' }, { opacity: 1, offset: 0.35 }, { transform: 'scale(.92)', offset: 0.72 }, { transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.4, 0, .5, 1)' });
      setTimeout(() => { if (!gone && mine === turn) sound('pop'); }, 230);
      await new Promise((ok) => { setTimeout(ok, 330); });
      if (gone || mine !== turn) return;
    }
  }

  // ---------------------------------------------------------------- pages

  /** Says whether the page has to be drawn anew. */
  function measure() {
    const w = spread.clientWidth || 360, h = spread.clientHeight || 500, now = () => JSON.stringify([size, two, low, abreast]), before = now();
    two = w >= 760 && h >= 420; low = h < 400;
    dialog.classList.toggle('is-two', two); dialog.classList.toggle('is-low', low);
    // The name of a sticker lies under it, and is a little larger under a large one
    const wide = (two ? w / 2 : w) - 26, tall = h - (low ? 38 : 46), fits = (cols, rows) => Math.min(wide / cols - 8, tall / rows - 17, (tall / rows - 3) / 1.17, 176);
    // One family in each row, or in each column where the page is low. Or two in a row: where that makes them larger, or their names would not fit otherwise
    const best = shown().filter((i) => !PAGES[i].levels).map((i) => {
      const many = PAGES[i].all.length / 3, one = low ? [many, 3] : [3, many], pairs = [6, Math.ceil(many / 2)], room = (cols) => wide / cols >= (low ? 75 : 79);
      const apart = PAGES[i].square || (room(one[0]) && (!room(6) || fits(...one) >= fits(...pairs)));
      return [i, apart ? 1 : 2, fits(...(apart ? one : pairs))];
    });
    abreast = Object.fromEntries(best);
    size = Math.max(38, Math.floor(Math.min(176, ...best.map(([, , most]) => most))));
    spread.style.setProperty('--s', `${size}px`); spread.classList.toggle('is-small', size < 72);
    return before !== now();
  }
  const shown = () => (two ? [at - (at % 2), at - (at % 2) + 1] : [at]).filter((i) => PAGES[i]);
  function go(to, first = false) {
    if (!PAGES[to] || (to === at && !first)) return;
    const from = at, before = shown().join();
    at = to; measure();
    if (!first && shown().join() === before) return mark();
    turn++;
    render(spread, shown().map((i) => pageOf(PAGES[i], i)));
    const still = first && chosen && spread.querySelector(`[data-word="${chosen.word}"]`);
    if (still) still.classList.add('is-told'); else { chosen = null; render(said, 'Tap one to read about it.'); }
    mark();
    if (!first) { sound('card'); if (!calm) spread.animate([{ transform: `translateX(${to > from ? 9 : -9}%)` }, { transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.2, .8, .2, 1)' }); }
    fill(turn);
  }
  function mark() {
    const open = shown();
    tabs.forEach((t, i) => { t.setAttribute('aria-current', open.includes(i) ? 'page' : 'false'); });
    back.setAttribute('aria-disabled', String(open[0] === 0)); next.setAttribute('aria-disabled', String(open.at(-1) === PAGES.length - 1));
  }

  dialog.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const step = two ? 2 : 1, to = { ArrowRight: at + step, ArrowLeft: at - step, PageDown: at + step, PageUp: at - step, Home: 0, End: PAGES.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault(); go(Math.max(0, Math.min(PAGES.length - 1, to)));
  });
  let press = null;
  spread.addEventListener('pointerdown', (e) => { press = e.isPrimary ? [e.clientX, e.clientY] : null; });
  spread.addEventListener('pointerup', (e) => { if (!press) return; const dx = e.clientX - press[0], dy = e.clientY - press[1]; press = null; if (Math.abs(dx) > SWIPE && Math.abs(dx) > 1.6 * Math.abs(dy)) go(at + (dx < 0 ? 1 : -1) * (two ? 2 : 1)); });

  const { closed, close: shut } = openDialog(dialog);
  const first = PAGES.findIndex((p) => news(p) > 0);
  go(first < 0 ? 0 : first, true);
  const seen = new ResizeObserver(() => { if (!gone && measure()) go(at, true); });
  seen.observe(spread);
  closed.then(() => { gone = true; seen.disconnect(); kept.clear(); });
  return { closed, close: () => shut() };
}
