// "How to play": one page at a time, and the picture is the main thing. The pages come from the game: ARCHITECTURE.md, "Guide".
import { GAMES } from '../../games/registry.js';
import { el } from '../dom.js';
import { modal, openDialog, toast } from '../ui.js';
import { icon } from './icons.js';
import { loadGame } from './loader.js';
import { play } from './sound.js';

const SWIPE_PX = 44, WOBBLE_PX = 8; // a tap may move a little
let loading = false;

export async function howToPlay(id) {
  if (loading) return;
  loading = true;
  const name = GAMES.find((g) => g.id === id)?.name ?? '';
  try {
    const def = await loadGame(id); // with its stylesheet, which the pictures need
    const pages = (await def.guide?.())?.default;
    if (pages?.length) openGuide(id, name, pages);
    else modal({ title: `How to play ${name}`, body: el('ul', { class: 'rules' }, (def.rules ?? []).map((r) => el('li', {}, r))) });
  } catch (err) {
    console.error(err);
    toast('This could not be loaded. Check your connection.', { tone: 'bad' });
  } finally { loading = false; }
}

function openGuide(id, name, pages) {
  const last = pages.length - 1, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let at = -1;

  const art = el('div', { class: `g-${id} guide-art` });
  const picture = el('div', { class: 'guide-picture', 'data-testid': 'guide-picture' }, art);
  // Every text lies in the same place, all but one unseen. The longest one sets the height, so nothing moves from page to page.
  const texts = pages.map((p) => el('div', { class: 'guide-page' }, el('h2', {}, p.title), el('p', {}, p.text)));
  const back = el('button', { type: 'button', class: 'btn guide-back', 'data-testid': 'guide-back', onclick: () => turn(at - 1) }, 'Back');
  const next = el('button', { type: 'button', class: 'btn btn--primary guide-next', autofocus: true, 'data-testid': 'guide-next', onclick: () => (at < last ? turn(at + 1) : close()) });
  const dots = pages.map((p, i) => el('button', { type: 'button', class: 'guide-dot', tabindex: '-1', 'aria-label': `Page ${i + 1}: ${p.title}`, onclick: () => turn(i) }));
  const dialog = el('dialog', { class: 'dialog guide', tabindex: '-1', 'aria-label': `How to play ${name}`, 'data-testid': 'guide' }, picture,
    el('div', { class: 'guide-words', 'aria-live': 'polite' }, texts), back, el('div', { class: 'guide-dots' }, dots), next,
    el('button', { type: 'button', class: 'icon-btn guide-close', 'aria-label': 'Close', 'data-testid': 'guide-close', onclick: () => close() }, icon('close')));

  function turn(to, from = 9) {
    if (!pages[to] || to === at) return;
    const side = to > at ? 1 : -1, first = at < 0;
    at = to;
    art.innerHTML = draw(pages[at]);
    texts.forEach((node, i) => node.classList.toggle('is-on', i === at));
    dots.forEach((dot, i) => dot.setAttribute('aria-current', i === at ? 'page' : 'false'));
    back.setAttribute('aria-disabled', String(at === 0)); // not `disabled`: that would drop the focus, and the keys with it
    next.textContent = at === last ? 'Close' : 'Next';
    if (first) return;
    play('click'); // for keys and swipes too
    if (!calm) art.animate([{ transform: `translateX(${side * from}%)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }

  dialog.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, PageDown: at + 1, PageUp: at - 1, Home: 0, End: last }[e.key];
    if (to !== undefined) { e.preventDefault(); turn(to); }
  });

  // ---- swipe: the picture follows the finger
  let grip = null; // the finger that is down: { id, x, y, dx, dy }
  const moves = () => !!grip && Math.hypot(grip.dx, grip.dy) > WOBBLE_PX;
  dialog.addEventListener('pointerdown', (e) => { grip = e.pointerType !== 'mouse' && e.isPrimary ? { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 } : null; });
  dialog.addEventListener('pointermove', (e) => {
    if (grip?.id !== e.pointerId) return;
    grip.dx = e.clientX - grip.x;
    grip.dy = e.clientY - grip.y;
    art.style.transform = moves() ? `translateX(${pages[at - Math.sign(grip.dx)] ? grip.dx : grip.dx / 5}px)` : '';
  });
  // Chrome takes a quick swipe for a scroll, even where nothing can scroll, and swallows the next tap as the one that stops it.
  dialog.addEventListener('touchmove', (e) => {
    if (e.cancelable && moves() && (Math.abs(grip.dx) > Math.abs(grip.dy) || dialog.scrollHeight <= dialog.clientHeight)) e.preventDefault();
  }, { passive: false });
  for (const type of ['pointerup', 'pointercancel']) dialog.addEventListener(type, (e) => {
    if (grip?.id !== e.pointerId) return;
    const { dx, dy } = grip, to = at - Math.sign(dx), held = art.style.transform;
    grip = null;
    art.style.transform = '';
    if (type === 'pointerup' && Math.abs(dx) > Math.max(SWIPE_PX, Math.abs(dy)) && pages[to]) turn(to, 60);
    else if (held && !calm) art.animate([{ transform: held }, { transform: 'none' }], { duration: 200, easing: 'ease-out' });
  });

  // ---- size: the picture gets all the height that the words leave. How much they need depends on the width, so ask them.
  function fit() {
    dialog.style.maxHeight = 'none';
    for (let rest = -1, need = 0; need > rest;) {
      rest = need;
      dialog.style.setProperty('--rest', `${rest}px`);
      need = Math.ceil(dialog.offsetHeight - picture.offsetHeight);
    }
    dialog.style.maxHeight = '';
  }
  let frame = 0;
  const size = new ResizeObserver(() => { cancelAnimationFrame(frame); frame = requestAnimationFrame(fit); });

  turn(0);
  const { closed, close } = openDialog(dialog);
  fit();
  size.observe(dialog);
  closed.then(() => { size.disconnect(); cancelAnimationFrame(frame); });
}

/** A picture that fails must not take the words with it. */
function draw(page) {
  try { return page.art(); } catch (err) { console.error(err); return ''; }
}
